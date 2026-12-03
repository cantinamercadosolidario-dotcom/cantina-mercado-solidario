import {handle} from './api/cantina.mjs';

export default {
  async fetch(request,env) {
    const url=new URL(request.url);
    if (url.pathname.startsWith('/api/')) return handle(request,env,url.pathname);
    if (url.pathname==='/equipe'||url.pathname==='/equipe/') {
      url.pathname='/';
      return env.ASSETS.fetch(new Request(url,request));
    }
    return env.ASSETS.fetch(request);
  }
};
