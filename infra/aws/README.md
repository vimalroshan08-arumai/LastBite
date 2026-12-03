# Legacy AWS deployment reference

The current backend uses Supabase Storage, not this Terraform module's
S3-compatible media bucket. The bucket resources are intentionally retained in
this legacy reference to avoid accidental removal of any existing bucket data.
Do not use this module for a new LastBite deployment until the AWS task
definition and its secrets are updated for Supabase Storage.

This Terraform starter creates the API's ECR repository, encrypted private media bucket, CloudWatch log group, least-privilege ECS task/execution roles, Fargate task definition, and ECS service registration. It intentionally does not create an AWS account, VPC, ALB/TLS certificate, RDS PostgreSQL, ElastiCache Redis, CloudFront distribution, DNS, Secrets Manager values, or a deploy pipeline.

Provide those shared/network resources first. The ECS task must run in private subnets with outbound access (NAT or the required VPC endpoints), use a security group reachable only from the ALB on port 3000, and have database/Redis reachability. Health checks should use `/health`; release verification should also check `/ready`.

Terraform usage:

```powershell
cd infra/aws/terraform
terraform init
terraform plan -var-file="prod.tfvars"
terraform apply -var-file="prod.tfvars"
```

Create `prod.tfvars` locally and never commit it. The `app_secrets` map must point to Secrets Manager ARNs for `DATABASE_URL`, `REDIS_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, and `COLLECTION_CODE_KEY`. Secret values are not stored in Terraform state by this starter. If your secret ARN uses a customer-managed KMS key, grant the ECS execution role `kms:Decrypt` for that key.

The app's `STORAGE_PUBLIC_ENDPOINT` must be a controlled public CDN origin (for example, a CloudFront distribution backed by the private media bucket with Origin Access Control). The bucket CORS rule permits browser `PUT` only from configured origins; it does not make bucket objects public.

The frontend must be hosted separately (for example, private S3 + CloudFront) and configured with `VITE_API_BASE_URL`. Set the API `CORS_ORIGIN` to those exact HTTPS origins. Configure TLS on the ALB and terminate HTTPS there. Use RDS automated backups/PITR, encrypted storage, private subnet placement, and a tested restore procedure.

## Release sequence

1. Build and push an immutable API image to the Terraform-created ECR repository.
2. Apply backward-compatible database migrations using a one-off task with the same image and production secrets: `npx prisma migrate deploy`.
3. Update the ECS task definition/service to the image digest and wait for healthy targets.
4. Verify `/health`, `/ready`, login, listing search, reservation creation/cancel, and shop collection in a staging environment before promotion.
5. Roll back to the prior image digest if health or core flows regress. Schema rollback is a separately reviewed operation; do not reverse destructive migrations automatically.

This is a reviewed starting point, not a production deployment or cost estimate. Terraform validation and AWS deployment require Terraform and credentials for the target account, neither of which are included here.
