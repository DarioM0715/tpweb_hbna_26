import {
  Body,
  Controller,
  HttpCode,
  Post,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { AuthService } from './auth.service.js';
import { loginSchema, type LoginDto } from './dto/auth.dto.js';
import { JwtAuthGuard, type AuthenticatedRequest } from './jwt-auth.guard.js';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('login')
  @HttpCode(200)
  login(@Body({ schema: loginSchema }) loginDto: LoginDto) {
    return this.authService.login(loginDto);
  }

  @Post('logout')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard)
  async logout(@Req() request: AuthenticatedRequest) {
    const sessionId = request.user?.sessionId;

    if (!sessionId) {
      throw new UnauthorizedException('Sesión no válida');
    }

    await this.authService.logout(sessionId);
    return { message: 'Sesión cerrada' };
  }
}
