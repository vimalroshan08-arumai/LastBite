output "api_repository_url" {
  value       = aws_ecr_repository.api.repository_url
  description = "ECR repository for immutable API image tags."
}

output "media_bucket_name" {
  value       = aws_s3_bucket.media.bucket
  description = "Private S3 bucket name for listing images."
}

output "ecs_service_name" {
  value       = aws_ecs_service.api.name
  description = "ECS service name for deployment automation."
}
