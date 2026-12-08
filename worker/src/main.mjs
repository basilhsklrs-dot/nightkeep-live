// Σημείο εισόδου του Worker: ενώνει το API με τα αρχεία της σελίδας.
import { handle } from './index.mjs';
import { ASSETS } from './assets.generated.mjs';

export default { fetch: (request, env) => handle(request, { ...env, STATIC: ASSETS }) };
