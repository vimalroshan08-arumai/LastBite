import {
  Body,
  Controller,
  Get,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service';
import { DemoAuthGuard } from './demo-auth.guard';
import {
  ChangePasswordDto,
  ForgotPasswordDto,
  GoogleOAuthDto,
  GoogleShopRegistrationDto,
  LoginDto,
  ResetPasswordDto,
  ShopRegistrationDto,
  ShopperRegistrationDto,
} from './auth.dto';
import { CurrentUser } from '../shared/current-user.decorator';
import type { AuthenticatedUser } from '../shared/auth.types';
import { JwtAuthGuard } from '../shared/jwt-auth.guard';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
  ) {}

  @Post('register/shopper')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  registerShopper(
    @Body() dto: ShopperRegistrationDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.auth.registerShopper(dto, request, response);
  }

  @Post('register/shop')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  registerShop(
    @Body() dto: ShopRegistrationDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.auth.registerShop(dto, request, response);
  }

  @Post('login')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  login(
    @Body() dto: LoginDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.auth.login(dto, request, response);
  }

  @Post('demo/shopper')
  @UseGuards(DemoAuthGuard)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  demoShopper(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.auth.demoLogin('shopper', request, response);
  }

  @Post('demo/shop')
  @UseGuards(DemoAuthGuard)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  demoShop(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.auth.demoLogin('shop', request, response);
  }

  @Post('refresh')
  refresh(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.auth.refresh(request, response);
  }

  @Post('logout')
  logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.auth.logout(request, response, user);
  }

  @Post('password/forgot')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.auth.forgotPassword(dto);
  }

  @Post('password/reset')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  resetPassword(@Body() dto: ResetPasswordDto) {
    return this.auth.resetPassword(dto);
  }

  @Post('password/change')
  @UseGuards(JwtAuthGuard)
  changePassword(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ChangePasswordDto,
  ) {
    return this.auth.changePassword(user, dto);
  }

  @Post('email/verification')
  @UseGuards(JwtAuthGuard)
  emailVerificationStructure() {
    return {
      status: 'planned',
      message: 'Email verification provider is not configured in this environment.',
    };
  }

  @Post('oauth/google')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  googleOAuth(
    @Body() dto: GoogleOAuthDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.auth.googleLogin(dto.credential, dto.role, request, response);
  }

  @Post('oauth/google/shop')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  googleShopRegistration(
    @Body() dto: GoogleShopRegistrationDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.auth.registerGoogleShop(dto.credential, dto, request, response);
  }

  @Get('session')
  @UseGuards(JwtAuthGuard)
  session(@CurrentUser() user: AuthenticatedUser) {
    return { user };
  }
}
