import { handleApi } from '../../../server/api.js';

const handler = (request: Request) => handleApi(request, process.env);
export { handler as PATCH, handler as OPTIONS };
