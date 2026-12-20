#!/usr/bin/env bash
# Deploy the Moving Day AI helper: IAM role + Lambda (Node.js 22) + public Function URL
# Requires: AWS CLI v2 (with `aws login` credentials) in ap-southeast-2.
set -euo pipefail
cd "$(dirname "$0")/.."
export AWS_REGION="${AWS_REGION:-ap-southeast-2}"
export AWS_DEFAULT_REGION="$AWS_REGION"
FN=moving-day-ai
ROLE=moving-day-ai-role
ACCOUNT=$(aws sts get-caller-identity --query Account --output text)

mkdir -p dist
cat > dist/trust.json <<'JSON'
{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Service":"lambda.amazonaws.com"},"Action":"sts:AssumeRole"}]}
JSON
cat > dist/bedrock-policy.json <<JSON
{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Action":["bedrock:InvokeModel"],"Resource":["arn:aws:bedrock:${AWS_REGION}::foundation-model/amazon.nova-lite-v1:0"]}]}
JSON

# 1) role (idempotent)
if ! aws iam get-role --role-name "$ROLE" >/dev/null 2>&1; then
  aws iam create-role --role-name "$ROLE" --assume-role-policy-document file://dist/trust.json --description "Moving Day Bedrock helper Lambda role" >/dev/null
  aws iam attach-role-policy --role-name "$ROLE" --policy-arn arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole
  aws iam put-role-policy --role-name "$ROLE" --policy-name bedrock-nova-lite --policy-document file://dist/bedrock-policy.json
  sleep 12
fi
ROLE_ARN=$(aws iam get-role --role-name "$ROLE" --query Role.Arn --output text)

# 2) package (no npm dependencies: AWS SDK v3 ships with the Node.js 22 runtime)
rm -f dist/moving-day-ai.zip
python3 - <<'PY'
import zipfile
with zipfile.ZipFile('dist/moving-day-ai.zip', 'w', zipfile.ZIP_DEFLATED) as z:
    z.write('lambda/index.mjs', 'index.mjs')
    z.write('lambda/core.mjs', 'core.mjs')
PY

# 3) function (idempotent)
if aws lambda get-function --function-name "$FN" >/dev/null 2>&1; then
  aws lambda update-function-code --function-name "$FN" --zip-file fileb://dist/moving-day-ai.zip >/dev/null
  aws lambda wait function-updated --function-name "$FN"
else
  aws lambda create-function --function-name "$FN" \
    --runtime nodejs22.x --handler index.handler --role "$ROLE_ARN" \
    --zip-file fileb://dist/moving-day-ai.zip \
    --timeout 45 --memory-size 256 \
    --environment "Variables={BEDROCK_MODEL_ID=amazon.nova-lite-v1:0}" >/dev/null
  aws lambda wait function-active --function-name "$FN"
fi

# 4) public Function URL with CORS
if ! aws lambda get-function-url-config --function-name "$FN" >/dev/null 2>&1; then
  aws lambda create-function-url-config --function-name "$FN" --auth-type NONE \
    --cors '{"AllowOrigins":["*"],"AllowHeaders":["content-type"],"AllowMethods":["POST"],"MaxAge":86400}' >/dev/null
  aws lambda add-permission --function-name "$FN" --statement-id FunctionURLAllowPublicAccess \
    --action lambda:InvokeFunctionUrl --principal '*' --function-url-auth-type NONE >/dev/null
  aws lambda add-permission --function-name "$FN" --statement-id FunctionURLInvokePublicAccess \
    --action lambda:InvokeFunction --principal '*' >/dev/null
  sleep 5
fi
URL=$(aws lambda get-function-url-config --function-name "$FN" --query FunctionUrl --output text)
echo "FUNCTION_URL=$URL"
echo "$URL" > dist/function-url.txt
