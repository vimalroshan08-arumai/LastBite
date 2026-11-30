import { Controller, Get, UseGuards } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import type { AuthenticatedUser } from "../shared/auth.types";
import { CurrentUser } from "../shared/current-user.decorator";
import { JwtAuthGuard } from "../shared/jwt-auth.guard";

@ApiTags("users")
@UseGuards(JwtAuthGuard)
@Controller("users")
export class UsersController {
  @Get("me")
  me(@CurrentUser() user: AuthenticatedUser) {
    return {
      id: user.id,
      role: user.role,
    };
  }
}
