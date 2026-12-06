import { Controller, Get } from '@nestjs/common';

const startedAt = new Date().toISOString();

@Controller('version')
export class VersionController {
  @Get()
  get() {
    const pr = process.env.PR_NUMBER;
    return {
      commit: process.env.GIT_SHA ?? 'dev',
      environment: process.env.APP_ENV ?? 'local',
      prNumber: pr && pr !== '0' ? Number(pr) : null,
      startedAt,
    };
  }
}
