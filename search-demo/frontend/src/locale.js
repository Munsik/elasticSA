import { createContext, useContext } from 'react';

export const Language = createContext('ko');

export function useText() {
  const english = useContext(Language) === 'en';
  return (ko, en) => english ? en : ko;
}

// Translate display labels only. Keep the strategy keys stable across runs and exports.
export function strategy(name,tr) {
  return tr(name,name.replace(/^균등 /,'Equal ').replace(/^의미 /,'Semantic ').replace(/^키워드 /,'Lexical '));
}

export function sourceName(name,tr) {
  return name==='데모 정답 세트' ? tr(name,'Demo judgments') : name;
}
