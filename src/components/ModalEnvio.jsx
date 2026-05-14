import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { sha256 } from 'js-sha256'
import styles from './ModalEnvio.module.css'

export function ModalEnvio({ contratos, contratoInicial, vendedorId, onClose, onSalvo }) {
  const [form, setForm] = useState({
    contrato_id:      contratoInicial?.id ?? '',
    cliente_nome:     '',
    cliente_cpf:      '',
    cliente_whatsapp: '',
    cliente_email:    '',
  })
  const [loading, setLoading] = useState(false)
  const [error,   setError]   = useState('')

  const contratoSel = contratos.find(c => c.id === form.contrato_id)

  function set(k, v) { setForm(f => ({ ...f, [k]: v })) }

  async function handleEnviar() {
    if (!form.contrato_id || !form.cliente_nome || !form.cliente_cpf || !form.cliente_whatsapp) {
      setError('Preencha todos os campos obrigatórios.'); return
    }
    setLoading(true); setError('')
    try {
      // Gera hash do documento
      const hashDoc = sha256([
        contratoSel?.nome ?? '', form.contrato_id,
        contratoSel?.conteudo_html ?? '',
        form.cliente_nome, form.cliente_cpf,
        new Date().toISOString(),
      ].join('|'))

      const { data, error: dbErr } = await supabase
        .from('envios')
        .insert({
          contrato_id:      form.contrato_id,
          vendedor_id:      vendedorId,
          cliente_nome:     form.cliente_nome,
          cliente_cpf:      form.cliente_cpf,
          cliente_whatsapp: form.cliente_whatsapp,
          cliente_email:    form.cliente_email,
          hash_documento:   hashDoc,
          status:           'pendente',
        })
        .select()
        .single()

      if (dbErr) throw dbErr

      // Registra na auditoria
      await supabase.from('auditoria').insert({
        envio_id:  data.id,
        evento:    'contrato_enviado',
        metadata:  { vendedor_id: vendedorId, contrato: contratoSel?.nome },
      })

      // Monta link e abre WhatsApp
      const link = `${window.location.origin}/assinar/${data.token_unico}`
      const msg  = encodeURIComponent(
        `Olá, ${form.cliente_nome}! 👋\n\nSegue o link para assinar seu contrato *"${contratoSel?.nome}"*:\n\n${link}\n\nO link é válido por 7 dias.`
      )
      window.open(`https://wa.me/55${form.cliente_whatsapp.replace(/\D/g,'')}?text=${msg}`, '_blank')

      onSalvo()
    } catch (e) {
      setError(e.message)
    }
    setLoading(false)
  }

  const linkPreview = form.cliente_nome
    ? `${window.location.origin}/assinar/[token]`
    : ''

  return (
    <div className={styles.overlay} onClick={e => e.target === e.currentTarget && onClose()}>
      <div className={styles.modal}>
        <div className={styles.header}>
          <div>
            <h3>Enviar contrato</h3>
            <p>Preencha os dados do cliente</p>
          </div>
          <button className={styles.closeBtn} onClick={onClose}>×</button>
        </div>

        <div className={styles.body}>
          <div className="field">
            <label>Contrato *</label>
            <select value={form.contrato_id} onChange={e => set('contrato_id', e.target.value)}>
              <option value="">Selecione...</option>
              {contratos.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
          </div>

          <div className="field">
            <label>Nome completo do cliente *</label>
            <input type="text" value={form.cliente_nome} onChange={e => set('cliente_nome', e.target.value)} placeholder="Ex.: Maria da Silva" />
          </div>

          <div className="row2">
            <div className="field">
              <label>CPF *</label>
              <input type="text" value={form.cliente_cpf} onChange={e => set('cliente_cpf', e.target.value)} placeholder="000.000.000-00" />
            </div>
            <div className="field">
              <label>WhatsApp *</label>
              <input type="text" value={form.cliente_whatsapp} onChange={e => set('cliente_whatsapp', e.target.value)} placeholder="(48) 99999-9999" />
            </div>
          </div>

          <div className="field">
            <label>E-mail (opcional)</label>
            <input type="email" value={form.cliente_email} onChange={e => set('cliente_email', e.target.value)} placeholder="cliente@email.com" />
          </div>

          {form.cliente_nome && contratoSel && (
            <div className={styles.waPreview}>
              <strong>📱 Prévia da mensagem WhatsApp</strong>
              <p>Olá, <em>{form.cliente_nome}</em>! Segue o link para assinar seu contrato <em>"{contratoSel.nome}"</em>...</p>
              <div className={styles.linkBox}>{linkPreview}</div>
            </div>
          )}

          {error && <p className={styles.error}>{error}</p>}
        </div>

        <div className={styles.footer}>
          <button className="btn-ghost" onClick={onClose}>Cancelar</button>
          <button className="btn-primary" onClick={handleEnviar} disabled={loading}>
            {loading ? 'Enviando...' : '📱 Enviar pelo WhatsApp'}
          </button>
        </div>
      </div>
    </div>
  )
}
