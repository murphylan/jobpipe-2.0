import { readAuthorizations } from "../../../lib/authorizations";
import { dataRoot } from "../../../lib/data-root";
export function GET(){return Response.json({authorizations:readAuthorizations(dataRoot())},{headers:{"Cache-Control":"no-store"}});}
