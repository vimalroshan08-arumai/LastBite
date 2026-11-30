variable "aws_region" {
  type        = string
  description = "AWS region containing the network, cluster, and shared services."
}

variable "project" {
  type        = string
  description = "Short lowercase project identifier."
  default     = "lastbite"
}

variable "environment" {
  type        = string
  description = "Environment name such as staging or prod."
}

variable "api_image" {
  type        = string
  description = "Immutable API image URI, preferably pinned by digest."
}

variable "ecs_cluster_arn" {
  type        = string
  description = "ARN of the pre-created ECS cluster."
}

variable "private_subnet_ids" {
  type        = list(string)
  description = "Private subnets with routes to required AWS endpoints/services."
}

variable "task_security_group_id" {
  type        = string
  description = "Task security group allowing port 3000 only from the ALB security group."
}

variable "api_target_group_arn" {
  type        = string
  description = "ALB target group for the API, with health check path /health."
}

variable "app_secrets" {
  type        = map(string)
  description = "Secret name to Secrets Manager ARN map; required names include DATABASE_URL, REDIS_URL, JWT_ACCESS_SECRET, JWT_REFRESH_SECRET, COLLECTION_CODE_KEY."
  sensitive   = true

  validation {
    condition = alltrue([
      for name in ["DATABASE_URL", "REDIS_URL", "JWT_ACCESS_SECRET", "JWT_REFRESH_SECRET", "COLLECTION_CODE_KEY"] :
      contains(keys(var.app_secrets), name)
    ])
    error_message = "app_secrets must include database, Redis, access/refresh JWT, and collection-code secrets."
  }
}

variable "browser_origins" {
  type        = list(string)
  description = "Exact HTTPS frontend origins allowed by API CORS and direct media uploads."
}

variable "storage_public_endpoint" {
  type        = string
  description = "HTTPS CDN base URL for private media objects; CloudFront/OAC is provisioned separately."
}

variable "task_cpu" {
  type        = number
  description = "Fargate task CPU units."
  default     = 512
}

variable "task_memory" {
  type        = number
  description = "Fargate task memory in MiB."
  default     = 1024
}

variable "desired_count" {
  type        = number
  description = "Desired API task count."
  default     = 2
}

variable "log_retention_days" {
  type        = number
  description = "CloudWatch log retention period."
  default     = 30
}

variable "impact_co2e_kg_per_kg" {
  type        = string
  description = "Reviewed estimated impact factor configured for completed pickups."
  default     = "0.62"
}
