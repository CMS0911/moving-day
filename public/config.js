/* Runtime config for 이삿날 (Moving Day).
 * aiEndpoint: public AWS Lambda Function URL (Amazon Bedrock helper, no auth, no secrets).
 * Created by scripts/deploy-lambda.sh — safe to publish: it only answers lease-contract
 * extraction and grounded rule Q&A; rate/size limits are enforced inside the function. */
window.MD_CONFIG = {
  aiEndpoint: 'https://ilghebmyimkoa2zjhbey56js7m0wjinw.lambda-url.ap-southeast-2.on.aws/'
};
