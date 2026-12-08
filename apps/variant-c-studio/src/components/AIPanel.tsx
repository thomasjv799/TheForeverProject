import { motion, AnimatePresence } from 'motion/react';
import { Sparkles, X } from 'lucide-react';
import { useStore } from '../store';
import { AIChat } from './AIChat';

export function AIPanel() {
  const open = useStore(s => s.ai); const setUI = useStore(s => s.setUI);
  return (
    <AnimatePresence>
      {open && <>
        <motion.div className="overlay" style={{ zIndex: 70, background: 'rgba(20,18,16,.18)' }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setUI({ ai: false })} />
        <motion.aside className="drawer" style={{ display: 'flex', flexDirection: 'column', width: 'min(440px,100vw)', zIndex: 75 }} role="dialog" aria-label="Ask Forever" initial={{ x: 60, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 60, opacity: 0 }} transition={{ duration: 0.22, ease: [0.2, 0.8, 0.2, 1] }}>
          <div className="flex jc-b ai-s mb12">
            <div><div className="flex ai-c g8"><Sparkles size={18} color="var(--rose)" /><span className="h2">Ask Forever</span></div><div className="small muted mt4">Sees Our space only · never your private notes</div></div>
            <button className="btn ghost icon" onClick={() => setUI({ ai: false })} aria-label="Close"><X size={16} /></button>
          </div>
          <div className="grow" style={{ minHeight: 0 }}><AIChat compact /></div>
        </motion.aside>
      </>}
    </AnimatePresence>
  );
}
