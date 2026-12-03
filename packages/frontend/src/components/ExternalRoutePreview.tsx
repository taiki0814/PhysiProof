import {useEffect,useRef} from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {externalRunningSource,type ExternalRouteGeometry} from '@my-app/shared';
export default function ExternalRoutePreview({segments,source}:{segments:ExternalRouteGeometry;source:string}){
  const element=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if(!element.current)return;
    const map=L.map(element.current,{scrollWheelZoom:false,attributionControl:false});
    // Geometry-only preview: no location sent to a basemap provider before consent.
    L.control.attribution({prefix:false}).addTo(map).addAttribution('GPX経路プレビュー / 背景地図なし');
    const lines=L.featureGroup(segments.map(s=>L.polyline(s,{color:externalRunningSource(source).color,weight:4}))).addTo(map);
    if(segments.length)map.fitBounds(lines.getBounds(),{padding:[24,24],maxZoom:17});else map.setView([35,139],10);
    const observer=new ResizeObserver(()=>map.invalidateSize());observer.observe(element.current);
    return()=>{observer.disconnect();map.remove();};
  },[segments,source]);
  return <div ref={element} className="pp-external-route-preview" role="img" aria-label="GPX経路のプレビュー（背景地図なし）"/>;
}
