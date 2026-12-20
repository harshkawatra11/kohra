#!/usr/bin/env bash
# Deploys the stack with the AWS CLI alone. MODEL_ID=<id> picks another Bedrock model. AWS_MAP=no skips Amazon Location.
# A Mapillary token is read from ../.mapillary-token if that file exists. It is never printed.
set -euo pipefail
cd "$(dirname "$0")"
export AWS_PROFILE="${AWS_PROFILE:-swasthyagrid}" AWS_REGION="${AWS_REGION:-ap-southeast-2}" AWS_PAGER=""
export AWS_DEFAULT_REGION="$AWS_REGION"
ACCT=$(aws sts get-caller-identity --query Account --output text)
B="kohra-deploy-$ACCT"
aws s3api head-bucket --bucket "$B" 2>/dev/null || aws s3 mb "s3://$B"
rm -rf src/__pycache__
aws cloudformation package --template-file template.yaml --s3-bucket "$B" --output-template-file packaged.yaml >/dev/null
PARAMS=("AwsMap=${AWS_MAP:-yes}")
[ -z "${MODEL_ID:-}" ] || PARAMS+=("ModelId=$MODEL_ID")
[ ! -s ../.mapillary-token ] || PARAMS+=("PhotoToken=$(tr -d '[:space:]' < ../.mapillary-token)")
[ -z "${GNANI_API_KEY:-}" ] || PARAMS+=("GnaniKey=$GNANI_API_KEY")
aws cloudformation deploy --stack-name kohra --template-file packaged.yaml \
  --capabilities CAPABILITY_IAM CAPABILITY_AUTO_EXPAND --no-fail-on-empty-changeset \
  --parameter-overrides "${PARAMS[@]}"
URL=$(aws cloudformation describe-stacks --stack-name kohra --query "Stacks[0].Outputs[?OutputKey=='Url'].OutputValue" --output text)
printf '%s' "$URL" > ../live-url.txt
echo "Live: $URL"
