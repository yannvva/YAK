import { useEffect, useRef } from 'react'
import { useAsk } from './ask'
import type { Job } from './flows'

/** Pose la question d'une automatisation à l'agent, avec les clés ouvertes ; n'affiche rien */
export default function AgentJob({ j }: { j: Job }) { const ia = useAsk(j.ag), once = useRef(false); useEffect(() => { if (once.current) return; once.current = true; ia.ask(j.q, { bare: j.bare, pid: j.pid }).then(r => j.ok(r.answer), j.ko) }, []); return null }
