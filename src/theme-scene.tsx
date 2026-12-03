import type {CSSProperties} from 'react';
import {UiIcon} from './ui';
const stars=[[6,21,2],[13,58,1],[19,13,1],[24,36,2],[32,65,1],[36,18,1],[41,49,2],[48,9,1],[53,29,1],[61,66,2],[65,16,1],[72,48,2],[78,8,1],[84,60,1],[91,24,2],[96,48,1]];
export function SkyScene({compact=false,dark}:{compact?:boolean;dark?:boolean}){
 return <span className={'sky-scene '+(compact?'sky-compact':'sky-wide')+(dark===undefined?'':dark?' sky-night':' sky-day')} aria-hidden="true"><span className="sky-day-layer"/><span className="sky-night-layer"/><span className="sky-stars">{stars.map(([x,y,s],i)=><i key={i} style={{left:x+'%',top:y+'%',width:s,height:s,'--star-delay':(i%5)*.26+'s'} as CSSProperties}/>)}</span><span className="sky-sun"><span/></span><span className="sky-moon"><span/></span><span className="sky-cloud cloud-a"/><span className="sky-cloud cloud-b"/><span className="sky-horizon"/></span>
}
export function ThemeSwitch({dark,onToggle}:{dark:boolean;onToggle:()=>void}){
 return <button type="button" className="theme-control celestial-toggle" aria-label={dark?'Light mode':'Dark mode'} title={dark?'Switch to light mode':'Switch to dark mode'} onClick={onToggle}><SkyScene compact/><span className="theme-toggle-label">{dark?'Light mode':'Dark mode'}</span></button>
}
export function Atmosphere(){return <div className="workspace-atmosphere" aria-hidden="true"><span className="ambient-day"/><span className="ambient-night"/></div>}
export function SkyBanner(){return <div className="sky-banner" aria-hidden="true"><SkyScene/><span className="sky-banner-label"><UiIcon name="car" size={17}/> DEALER ADMIN</span></div>}
