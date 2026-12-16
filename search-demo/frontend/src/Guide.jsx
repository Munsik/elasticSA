import { useEffect, useState } from 'react';
import { ArrowRight, Maximize2, Minimize2, ArrowDown, GitMerge, SlidersHorizontal } from 'lucide-react';
import { useText } from './locale';

export function usePresentation() {
  const [active,setActive] = useState(false);
  useEffect(()=>{
    function sync() { if (!document.fullscreenElement) setActive(false); }
    function key(e) { if (e.key==='Escape') setActive(false); }
    document.addEventListener('fullscreenchange',sync);
    document.addEventListener('keydown',key);
    return ()=>{
      document.removeEventListener('fullscreenchange',sync);
      document.removeEventListener('keydown',key);
    };
  },[]);
  async function toggle() {
    setActive(!active);
    try {
      if (active && document.fullscreenElement) await document.exitFullscreen();
      else if (!active) await document.documentElement.requestFullscreen?.();
    } catch {
      // Embedded browsers may only support the distraction-free layout.
    }
  }
  return [active,toggle];
}

export function Toolbar({language,setLanguage,present,toggle,children}) {
  const t=useText();
  const Icon=present ? Minimize2 : Maximize2;
  return <header className="flex flex-wrap items-center gap-3 pb-5">
    <div className="flex items-center gap-3 mr-auto">
      <div className="bg-slate-900 text-teal-300 p-3 rounded-2xl"><GitMerge size={24}/></div>
      <div><div className="text-[11px] font-bold tracking-[.18em] text-teal-700">ELASTICSEARCH · ES|QL</div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">Hybrid Search Lab</h1>
      </div>
    </div>
    {children}
    <button className="px-3 py-2.5 text-sm border bg-white rounded-lg" lang={language==='ko'?'en':'ko'}
      onClick={()=>setLanguage(language==='ko'?'en':'ko')}>{t('English','한국어')}</button>
    <button className="px-3 py-2.5 bg-slate-900 text-white rounded-lg text-sm" onClick={toggle} aria-pressed={present}>
      <Icon size={15} className="inline mr-2"/>{present?t('발표 종료','Exit presentation'):t('발표 모드','Present')}
    </button>
  </header>;
}

export function Pipeline({settings:s,executed}) {
  const t=useText();
  const [focus,setFocus]=useState(null);
  const steps=[
    ['BM25',t('제목 · 본문','Title · Body'),t('제목과 본문을 각각 검색합니다.','Search title and body independently.')],
    ['Semantic','Jina v5',t('질문과 의미가 가까운 문서를 찾습니다.','Retrieve documents with similar meaning.')],
    ['FUSE',s.fusion==='rrf'?'RRF · k '+s.rankConstant:'Linear · Min-Max',t('제목 / 본문 / 의미 가중치','Title / body / semantic weights')+' '+s.weights.join(' / ')],
    ['RERANK',s.rerank?'Jina · Top '+s.rerankCandidates:'OFF',s.rerank?t('결합 후보를 다시 채점하고 점수순으로 정렬합니다.','Rescore the fused candidates and sort by score.'):t('결합 순위를 유지합니다.','Keep the fused order.')],
  ];
  const node=i=><button type="button" aria-pressed={i===focus} onClick={()=>setFocus(i===focus?null:i)}
    className={'w-full text-left px-3 py-2.5 rounded-xl border '+(focus===i?'bg-teal-300 border-teal-300 text-slate-950':'bg-white/5 border-white/20 hover:border-teal-300')}>
    <b className="block text-sm">{steps[i][0]}</b><span className="text-xs">{steps[i][1]}</span>
  </button>;
  const arrow=<><ArrowRight size={18} className="text-teal-300 hidden sm:block"/><ArrowDown size={16} className="text-teal-300 sm:hidden"/></>;
  return <section className="bg-slate-900 text-white rounded-2xl p-4 mb-4">
    <h2 className="text-sm font-semibold mb-3 text-teal-200">{executed?t('마지막 검색 경로','Last search pipeline'):t('다음 검색 경로','Next search pipeline')}</h2>
    <div className="flex flex-col sm:flex-row items-center gap-2">
      <div className="w-full grid grid-cols-2 gap-2 sm:flex-[2]">{node(0)}{node(1)}</div>
      {arrow}<div className="w-full sm:flex-1">{node(2)}</div>{arrow}<div className="w-full sm:flex-1">{node(3)}</div>
    </div>
    <p aria-live="polite" className="mt-3 text-xs text-slate-200">{focus===null?
      t('병렬 검색 → 결합 → 선택적 재정렬 · 각 단계를 눌러 설명을 확인하세요.','Parallel retrieval → fusion → optional reranking. Select a stage to explore.'):steps[focus][2]}</p>
  </section>;
}

export function Launch({choose,benchmark}) {
  const t=useText();
  const cards=[
    [t('정확한 키워드','Specific keywords'),t('VPN 접속 오류','VPN connection error'),'lexical'],
    [t('표현이 다른 질문','Different wording'),t('오후에만 쉬고 싶어요','Can I take the afternoon off?'),'vector'],
    [t('세 방식 비교','Compare all three'),t('신입사원 첫날 준비','First day onboarding'),'compare'],
  ];
  return <section className="mb-5">
    <h2 className="text-lg font-semibold text-slate-900">{t('어떤 질문으로 시작할까요?','What would you like to try?')}</h2>
    <p className="text-sm text-slate-600 mt-1 mb-3">{t('예시를 선택하면 검색어와 방식이 채워집니다. 검색 버튼으로 실행하세요.','Choose a query and method, then press Search to run.')}</p>
    <div className="grid sm:grid-cols-3 gap-3">
      {cards.map(([label,q,mode])=><button key={mode} className="bg-white rounded-xl p-4 text-left border hover:border-teal-500 hover:shadow-sm" onClick={()=>choose(q,mode)}>
        <span className="text-xs text-teal-700 font-bold">{label}</span>
        <span className="block text-sm mt-2 font-medium">{q} <ArrowRight size={14} className="inline"/></span>
      </button>)}
    </div>
    <button className="mt-3 py-2 text-sm text-blue-700 font-medium" onClick={benchmark}>
      <SlidersHorizontal size={15} className="inline mr-2"/>{t('여러 질문의 품질과 속도 비교하기','Compare quality and speed across queries')} →
    </button>
  </section>;
}

export function Shift({from,to}) {
  const t=useText();
  if (from==null && to==null) return null;
  const delta=from-to;
  const value=from==null?t('진입','New'):to==null?t('이탈','Out'):delta>0?'↑ '+delta:delta<0?'↓ '+(-delta):'=';
  const color=from==null?'text-blue-800 bg-blue-50':to==null?'text-slate-700 bg-slate-100':delta>0?'text-teal-800 bg-teal-50':delta<0?'text-rose-800 bg-rose-50':'text-slate-600 bg-slate-100';
  return <span className={'inline-block rounded px-1.5 py-0.5 font-semibold text-xs '+color}>{value}</span>;
}
