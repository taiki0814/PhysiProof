import sharp from 'sharp';
import {writeFile} from 'node:fs/promises';

export async function writeEmblemCollectionMigration({collections,startOrder,migration,description}) {
  const quote=v=>"'"+String(v).replaceAll("'","''")+"'";
  const row=v=>'('+v.map(quote).join(', ')+')';
  const assets=[],versions=[],images=[];
  for(const [designs,prefix,category,render] of collections){
    for(const [i,design] of designs.entries()){
      const [code,name]=design,id='style-crest-'+prefix+'-'+code;
      const base='uniform-field-v1/crests/'+id+'/1';
      const full=base+'/full',thumb=base+'/thumbnail';
      const png=sharp(Buffer.from(render(design,i))).ensureAlpha();
      const opts={compressionLevel:9,adaptiveFiltering:true};
      images.push(row([full,(await png.clone().png(opts).toBuffer()).toString('base64')]),
        row([thumb,(await png.clone().resize(108,108).png(opts).toBuffer()).toString('base64')]));
      const order=startOrder+assets.length, description=category+'コレクションのオリジナル章。';
      const metadata={id,kind:'emblem',name,category,description,status:'published',sort_order:order,revision:1,builtin:false,width:160,height:160,
        color_mode:'original',placement:'all',scale:100,model_definition:null,drawing_available:false,
        image_path:'/api/uniform-assets/'+id+'/versions/1/image/full',thumbnail_path:'/api/uniform-assets/'+id+'/versions/1/image/thumbnail'};
      assets.push(row([id,'emblem',name,category,description,'published',order,1]));
      versions.push(row([id,1,JSON.stringify(metadata),full,thumb]));
    }
  }
  function insert(table,columns,rows){
    const prefix='INSERT OR IGNORE INTO '+table+' ('+columns+') VALUES\n';
    const statements=[];
    let chunk=[],length=prefix.length;
    for(const value of rows){
      if(value.length+prefix.length>60_000)throw Error('Artwork exceeds SQL statement budget');
      if(length+value.length+2>60_000){statements.push(prefix+chunk.join(',\n')+';');chunk=[];length=prefix.length;}
      chunk.push(value);length+=value.length+2;
    }
    if(chunk.length)statements.push(prefix+chunk.join(',\n')+';');
    return statements.join('\n\n');
  }
  await writeFile(new URL('../packages/backend/migrations/'+migration,import.meta.url),[
    '-- '+description,
    insert('uniform_field_images','image_key,png_base64',images),
    insert('uniform_assets','id,kind,name,category,description,status,sort_order,revision',assets),
    insert('uniform_asset_versions','asset_id,revision,metadata_json,image_key,thumbnail_key',versions),
  ].join('\n\n')+'\n');
  console.log({collections:collections.map(([items,,name])=>[name,items.length]),images:images.length});
}
