import { handleApi } from '../../server/api';

const handler = (request: Request) => handleApi(request, process.env);
export { handler as GET, handler as PATCH, handler as OPTIONS };
