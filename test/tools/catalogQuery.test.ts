import { describe,it,expect,vi } from 'vitest';
const search=vi.hoisted(()=>vi.fn());
vi.mock('../../src/commerce/repo',()=>({CommerceRepo:class {search=search}}));
import { catalogQueryTool } from '../../src/tools/catalogQuery';

describe('catalogQuery: structured authority',()=>{
  it('returns D1 offers without consulting RAG',async()=>{
    const env:any={AI:{run:vi.fn()},KB:{query:vi.fn()}};
    search.mockResolvedValue([{id:'consulta',priceMinor:8000,advanceMinor:null,block:'advance_missing'}]);
    expect(await catalogQueryTool(env).execute!({query:'consulta'},{} as any)).toMatchObject({status:'found',source:'catalog',matches:[{priceMinor:8000}]});
    expect(env.AI.run).not.toHaveBeenCalled();expect(env.KB.query).not.toHaveBeenCalled();
  });
  it('never uses vector prices when catalog has no matches',async()=>{
    const env:any={KB:{query:vi.fn()}};search.mockResolvedValue([]);
    expect(await catalogQueryTool(env).execute!({query:'desconocido'},{} as any)).toMatchObject({status:'not_found',source:'catalog',matches:[]});
    expect(env.KB.query).not.toHaveBeenCalled();
  });
  it('fails closed without disclosing database errors',async()=>{
    search.mockRejectedValue(new Error('database internal secret'));
    const result=await catalogQueryTool({} as any).execute!({query:'consulta'},{} as any);
    expect(result).toMatchObject({status:'error',matches:[]});
    expect(JSON.stringify(result)).not.toContain('internal secret');
  });
});
