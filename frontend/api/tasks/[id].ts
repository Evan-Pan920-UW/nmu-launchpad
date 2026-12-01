import { handleApi } from '../../server/api.js';

const handler = (request: Request) => handleApi(request, process.env);
export { handler as GET, handler as POST, handler as PATCH, handler as OPTIONS };
