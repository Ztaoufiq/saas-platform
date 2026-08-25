import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString } from 'class-validator';

export class RefreshTokenDto {
  @ApiProperty({
    description:
      'Refresh token opaque reçu lors de la connexion ou de la dernière rotation',
    example: 'q3f9x1Lp_2mN8vR7tK4wZ6yB0cD5eF8gH1iJ3kL5mNo7pQ9rS1tU3v',
  })
  @IsString()
  @IsNotEmpty()
  refreshToken: string;
}
