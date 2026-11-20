import { handleApi } from '../../../server/api.js';

const handler = (request: Request) => handleApi(request, process.env);
export { handler as POST, handler as OPTIONS };
