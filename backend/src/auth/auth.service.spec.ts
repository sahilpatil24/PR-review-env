import { ConflictException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { UsersService } from '../users/users.service';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  let service: AuthService;
  const users = { findByEmail: jest.fn(), create: jest.fn() };
  const jwt = { sign: jest.fn().mockReturnValue('signed-token') };

  beforeEach(async () => {
    jest.clearAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: UsersService, useValue: users },
        { provide: JwtService, useValue: jwt },
      ],
    }).compile();
    service = moduleRef.get(AuthService);
  });

  it('rejects an email that is already registered', async () => {
    users.findByEmail.mockResolvedValue({ id: '1' });
    await expect(
      service.register({ email: 'a@b.co', password: 'password123' }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('stores a hash (never the raw password) and returns a token', async () => {
    users.findByEmail.mockResolvedValue(null);
    users.create.mockImplementation((email: string, hash: string) =>
      Promise.resolve({ id: '1', email, passwordHash: hash }),
    );

    const result = await service.register({
      email: 'a@b.co',
      password: 'password123',
    });

    expect(result).toEqual({ accessToken: 'signed-token' });
    const storedHash = users.create.mock.calls[0][1] as string;
    expect(storedHash).not.toBe('password123');
  });
});
