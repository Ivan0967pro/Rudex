import { planScene } from './timeline.cjs';
import beatmap from './data/beatmap.json';
import manifest from './data/layers-manifest.json';
import format from './format.json';
import React from 'react';
import { Composition } from 'remotion';
import {
  PuppetHeadbopScene,
  type PuppetHeadbopSceneProps,
} from './PuppetHeadbopScene';

const plan = planScene(beatmap, manifest.canvas, format.aspect);

export const DEFAULT_SCENE_PROPS: PuppetHeadbopSceneProps = {
  draftNoFx: false,
  acts: false,
  dropBackgroundFile: '',
  backgroundFile: 'layers/background_clean.png',
  puppetBaseDir: 'puppet-parts',
  audioFile: 'track.wav',
  blinkExpressionFile: '',
  dropExpressionFile: '',
  preset: 'headbop',
  bobIntensity: 1.0,
  alternateTiltDeg: 8.5,
  squashAmount: 0.028,
  anticipationMs: 115,
  heroZoom: 1.04,
};

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="PuppetHeadbop"
      component={PuppetHeadbopScene}
      durationInFrames={plan.durationInFrames}
      fps={plan.fps}
      width={plan.width}
      height={plan.height}
      defaultProps={DEFAULT_SCENE_PROPS}
    />
  );
};
