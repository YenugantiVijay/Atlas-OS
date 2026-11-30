// Company workspaces expose workforce tools only. Product grants are enforced independently on the server.
const companyRoutes = new Set(['/', '/people', '/payroll', '/bank-accounts', '/team', '/team/staff', '/team/advances', '/attendance', '/attendance/my', '/settings', '/audit', '/support', '/portals']);
export function companyPathAllowed(path:string) {return companyRoutes.has(path);}
