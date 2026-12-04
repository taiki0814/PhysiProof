import {Hono} from 'hono';
import {zValidator} from '@hono/zod-validator';
import {HTTPException} from 'hono/http-exception';
import type {D1Database} from '@cloudflare/workers-types';
import {routeProposalRequestSchema} from '@my-app/shared';
import {firebaseAuth} from '../middleware/auth';
import {claimRouteBudget,generateRouteProposal,RouteProposalError} from '../services/routeProposals';
type Env={Bindings:{DB:D1Database};Variables:{firebaseUser:{sub:string}}};
export const routeProposalRoutes=new Hono<Env>()
  .onError((e,c)=>c.json({error:e instanceof HTTPException&&e.status===400?'入力内容を確認してください。':'参考ルートを生成できませんでした。時間を置いて再試行してください。'},e instanceof HTTPException&&e.status===400?400:503))
  .use('*',firebaseAuth)
  .use('*',async(c,next)=>{
    const reader=c.req.raw.body?.getReader();if(reader){let size=0;const chunks:Uint8Array[]=[];
      try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>2048){void reader.cancel();return c.json({error:'入力が大きすぎます。'},413);}chunks.push(value);}}catch{return c.json({error:'入力を読み込めません。'},400);}
      const bytes=new Uint8Array(size);let offset=0;for(const part of chunks){bytes.set(part,offset);offset+=part.byteLength;}c.req.raw=new Request(c.req.raw,{body:bytes});
    }await next();
  })
  .post('/',zValidator('json',routeProposalRequestSchema),async c=>{
    const p=c.req.valid('json'),now=Date.now();
    if(now-p.located_at_ms>60000||p.located_at_ms-now>30000)return c.json({error:'現在地を再取得してから生成してください。'},400);
    try{await claimRouteBudget(c.env.DB,c.get('firebaseUser').sub,now);const proposal=await generateRouteProposal(c.env.DB,p,c.req.raw.signal);return c.json(proposal);}
    catch(e){if(e instanceof RouteProposalError){c.header('Retry-After',String(e.retrySeconds));return c.json({error:e.message},e.status);}return c.json({error:'参考ルートを生成できませんでした。時間を置いて再試行してください。'},503);}
  });
