import { INDUSTRY_TOOLS, type IndustryToolId } from '../../../src/lib/industry-tools';
import { APP_CONFIG } from './releases';

export { INDUSTRY_TOOLS };
export const industryDownloadHref = (id: string) => id === 'company' ? '/company/' : `/workspaces/${id}/`;

export function industryLaunch(id: IndustryToolId) {
  const configured = (id==='company' ? (import.meta.env.PUBLIC_PEOPLE_APP_URL || 'https://atlas-os-8328y-people.web.app/') : APP_CONFIG.webAppUrl).trim();
  const localPreview = import.meta.env.DEV && !configured;
  try {
    const url = new URL(configured || (localPreview ? 'http://127.0.0.1:5173/' : ''));
    const localHttp = import.meta.env.DEV && url.protocol === 'http:' &&
      ['127.0.0.1', 'localhost'].includes(url.hostname);
    if ((!localHttp && url.protocol !== 'https:') || url.username || url.password) return undefined;
    url.searchParams.set('tool', id);
    if(id==='company')url.searchParams.set('portal','owner');
    url.hash = '/';
    return {
      url: url.href,
      local: localHttp,
    };
  } catch {
    return undefined;
  }
}
