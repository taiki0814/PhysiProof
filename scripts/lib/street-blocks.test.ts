import {describe,it,expect} from 'vitest';
import {publicStreet,streetBlocks,type StreetWay} from './street-blocks';
const geometry=[{lat:35,lon:139},{lat:35,lon:139.002},{lat:35.002,lon:139.002},{lat:35.002,lon:139}];
const way=(id:number,nodes:number[],tags:Record<string,string>={}):StreetWay=>({type:'way',id,nodes,geometry:nodes.map(n=>geometry[n-1]),tags:{highway:'residential',...tags}});
describe('public street block extraction',()=>{
  it('joins real shared nodes across separate ways and keeps all source IDs',()=>{
    const faces=streetBlocks([way(10,[1,2,3]),way(20,[3,4,1])]);
    expect(faces).toHaveLength(1);expect(faces[0].points).toHaveLength(4);expect(faces[0].wayIds).toEqual([10,20]);
  });
  it('does not manufacture a connection between nearby but separate endpoints',()=>{
    const other=way(20,[3,4,1]);other.nodes=[30,4,10];
    expect(streetBlocks([way(10,[1,2,3]),other])).toHaveLength(0);
  });
  it('excludes private access and grade-separated road boundaries',()=>{
    const cases:Record<string,string>[]=[{access:'private'},{foot:'no'},{bridge:'viaduct'},{tunnel:'yes'},{layer:'1'},{'foot:conditional':'yes @ (09:00-17:00)'}];
    for(const tags of cases){
      expect(streetBlocks([way(10,[1,2,3]),way(20,[3,4,1],tags)])).toHaveLength(0);
    }
    expect(publicStreet({highway:'path'})).toBe(false);
    expect(publicStreet({highway:'path',foot:'designated'})).toBe(true);
  });
});
