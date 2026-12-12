import { apiRouter } from '../../../server/api';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = (request: Request) => apiRouter.handle(request);
export const POST = (request: Request) => apiRouter.handle(request);
export const PUT = (request: Request) => apiRouter.handle(request);
export const DELETE = (request: Request) => apiRouter.handle(request);
