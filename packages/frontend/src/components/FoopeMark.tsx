export default function FoopeMark({size=40}:{size?:number}){
  return <img className="pp-brand-mark" src="/brand/foope-icon.svg?v=20261210" alt="" aria-hidden="true" width={size} height={size} style={{display:'block',flexShrink:0,borderRadius:Math.round(size*.22)}}/>;
}
