// The Worker deployed to the person's Cloudflare account. It alone holds the gateway token (a secret binding); packages
// hold only this Worker's address and the app id. All state lives in one Durable Object, which serialises calls, so a
// nonce is checked and remembered with no other call in between.
import { DurableObject } from 'cloudflare:workers';
import { createRelay } from './core.mjs';

export class RelayState extends DurableObject {
  constructor(ctx, env) { super(ctx, env); this.relay = createRelay({ storage: ctx.storage, env }); }
  fetch(request) { return this.relay.handle(request); }
}

export default {
  fetch(request, env) { return env.RELAY.get(env.RELAY.idFromName('relay')).fetch(request); },
};
