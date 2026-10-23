import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { TenantGuard } from '../../common/tenancy/tenant.guard';
import { InviteMemberUseCase } from '../../core/application/use-cases/invite-member.use-case';
import { ListUsersUseCase } from '../../core/application/use-cases/list-users.use-case';
import { RemoveUserUseCase } from '../../core/application/use-cases/remove-user.use-case';
import { UpdateUserRoleUseCase } from '../../core/application/use-cases/update-user-role.use-case';
import { CurrentUser } from '../../infra/auth/current-user.decorator';
import type { AuthenticatedUser } from '../../infra/auth/current-user.decorator';
import { JwtAuthGuard } from '../../infra/auth/jwt-auth.guard';
import { ListUsersQueryDto } from './dto/list-users-query.dto';
import { UpdateUserRoleDto } from './dto/update-user-role.dto';
import { toUserResponseDto } from './dto/user-response.mapper';

@ApiTags('users')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, TenantGuard)
@Controller('users')
export class UsersController {
  constructor(
    private readonly listUsers: ListUsersUseCase,
    private readonly updateUserRole: UpdateUserRoleUseCase,
    private readonly removeUser: RemoveUserUseCase,
    private readonly inviteMember: InviteMemberUseCase,
  ) {}

  @Get('me')
  me(@CurrentUser() user: AuthenticatedUser) {
    return user;
  }

  @Get()
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListUsersQueryDto,
  ) {
    const page = await this.listUsers.execute({
      tenantId: user.tenantId,
      limit: query.limit ?? 20,
      cursor: query.cursor ?? null,
    });
    return {
      items: page.items.map((item) => toUserResponseDto(item)),
      nextCursor: page.nextCursor,
    };
  }

  @Patch(':id')
  async updateRole(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserRoleDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const updated = await this.updateUserRole.execute({
      tenantId: user.tenantId,
      actorId: user.id,
      userId: id,
      role: dto.role,
    });
    return toUserResponseDto(updated);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    await this.removeUser.execute({
      tenantId: user.tenantId,
      actorId: user.id,
      userId: id,
    });
  }

  @Post(':id/invite')
  @HttpCode(HttpStatus.OK)
  async invite(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const invited = await this.inviteMember.execute({
      tenantId: user.tenantId,
      actorId: user.id,
      userId: id,
      invitedByEmail: user.email,
    });
    return toUserResponseDto(invited);
  }
}
