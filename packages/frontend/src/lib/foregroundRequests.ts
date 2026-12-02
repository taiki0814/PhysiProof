/** A response started before the page slept must not invalidate a healthy native run after resume. */
export function foregroundRequests(visible:()=>boolean) {
  let generation=0, pending:number|null=null;
  return {
    begin() { if(!visible()||pending===generation)return null; pending=generation;return generation; },
    current(ticket:number) { return ticket===generation&&visible(); },
    end(ticket:number) { if(pending===ticket)pending=null; },
    invalidate() { generation++;pending=null; },
  };
}
