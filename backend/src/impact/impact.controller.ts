import { Controller, Get, Query, UseGuards } from "@nestjs/common";
import { UserRole } from "@prisma/client";
import { ApiTags } from "@nestjs/swagger";
import type { AuthenticatedUser } from "../shared/auth.types";
import { CurrentUser } from "../shared/current-user.decorator";
import { JwtAuthGuard } from "../shared/jwt-auth.guard";
import { Roles } from "../shared/roles.decorator";
import { RolesGuard } from "../shared/roles.guard";
import { ImpactService } from "./impact.service";

@ApiTags("impact")
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller("impact")
export class ImpactController {
  constructor(private readonly impact: ImpactService) {}

  @Get("summary")
  @Roles(UserRole.SHOPPER, UserRole.SHOP_OWNER)
  summary(@CurrentUser() user: AuthenticatedUser) {
    return this.impact.summary(user);
  }

  @Get("monthly")
  @Roles(UserRole.SHOPPER, UserRole.SHOP_OWNER)
  monthly(
    @CurrentUser() user: AuthenticatedUser,
    @Query("months") months?: string,
  ) {
    return this.impact.monthly(user, Number(months) || 6);
  }

  @Get("recent")
  @Roles(UserRole.SHOPPER, UserRole.SHOP_OWNER)
  recent(
    @CurrentUser() user: AuthenticatedUser,
    @Query("limit") limit?: string,
  ) {
    return this.impact.recent(user, Number(limit) || 10);
  }

  @Get("weekly")
  @Roles(UserRole.SHOPPER, UserRole.SHOP_OWNER)
  weekly(
    @CurrentUser() user: AuthenticatedUser,
    @Query("weeks") weeks?: string,
  ) {
    return this.impact.weekly(user, Number(weeks) || 8);
  }

  @Get("categories")
  @Roles(UserRole.SHOP_OWNER)
  categories(@CurrentUser() user: AuthenticatedUser) {
    return this.impact.categoryBreakdown(user);
  }

  @Get("export")
  @Roles(UserRole.SHOPPER, UserRole.SHOP_OWNER)
  export(@CurrentUser() user: AuthenticatedUser) {
    return this.impact.exportReport(user);
  }
}
