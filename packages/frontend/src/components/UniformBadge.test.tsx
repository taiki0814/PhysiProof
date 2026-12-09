import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {describe,it,expect} from 'vitest';
import {createDefaultUniform} from '@my-app/shared';
import {UniformBadge,UniformLocationPin} from './UniformBadge';
describe('equipped outfit badge and location direction',()=>{
  it('renders the actual colors and accessible outfit label',()=>{
    const design=createDefaultUniform();design.colors.body='#ed127a';
    const html=renderToStaticMarkup(<UniformBadge design={design} label="Runnerの個人ユニフォーム"/>);
    expect(html).toContain('#ed127a');expect(html).toContain('Runnerの個人ユニフォーム');
  });
  it('has a standard outfit before the equipped design loads',()=>{
    expect(renderToStaticMarkup(<UniformBadge/>)).toContain('<svg');
    expect(renderToStaticMarkup(<UniformBadge team/>)).toContain(createDefaultUniform(true).colors.body);
  });
  it('normalises heading while leaving the shirt upright and omits unknown direction',()=>{
    const html=renderToStaticMarkup(<UniformLocationPin heading={-90}/>);
    expect(html).toContain('rotate(270deg)');expect(html).toContain('現在地の着用ユニフォーム');
    expect(renderToStaticMarkup(<UniformLocationPin heading={null}/>)).not.toContain('pp-uniform-bearing');
    expect(renderToStaticMarkup(<UniformLocationPin heading={NaN}/>)).not.toContain('pp-uniform-bearing');
  });
});
