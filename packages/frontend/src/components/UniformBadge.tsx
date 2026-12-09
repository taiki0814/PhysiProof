import {memo} from 'react';
import {createDefaultUniform,type UniformDesign} from '@my-app/shared';
import UniformPreview from './UniformPreview';
import './UniformBadge.css';

const standardUniform=createDefaultUniform();
const standardTeamUniform=createDefaultUniform(true);
export const UniformBadge=memo(function UniformBadge({design,label='着用ユニフォーム',className='',team=false}:{design?:UniformDesign|null;label?:string;className?:string;team?:boolean}) {
  const fallback=team?standardTeamUniform:standardUniform;
  return <div className={`pp-uniform-thumb ${className}`}><UniformPreview design={design??fallback} compact label={label} placeholder={<UniformPreview design={fallback} compact label="標準ユニフォーム（素材の読込待ち）"/>}/></div>;
});

export function UniformLocationPin({design,heading,team=false}:{design?:UniformDesign|null;heading:number|null;team?:boolean}) {
  const bearing=heading!==null&&Number.isFinite(heading)?((heading%360)+360)%360:null;
  return <div className="pp-uniform-location-pin">
    <div className="pp-uniform-location-body"><UniformBadge design={design} team={team} label="現在地の着用ユニフォーム"/></div>
    {bearing!==null&&<span className="pp-uniform-bearing" aria-hidden="true"><span style={{transform:`rotate(${bearing}deg)`}}>↑</span></span>}
  </div>;
}
