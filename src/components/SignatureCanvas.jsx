import { useSignatureCanvas } from '../hooks/useSignatureCanvas'
import styles from './SignatureCanvas.module.css'

export function SignatureCanvas({ label, onRef }) {
  const { canvasRef, hasSignature, clear, toBase64 } = useSignatureCanvas()

  // Expõe toBase64 ao pai via callback ref
  if (onRef) onRef({ toBase64, hasSignature })

  return (
    <div className={styles.wrapper}>
      {label && <span className={styles.label}>{label}</span>}
      <div className={`${styles.area} ${hasSignature ? styles.hasSig : ''}`}>
        <canvas ref={canvasRef} className={styles.canvas} />
        {!hasSignature && (
          <div className={styles.placeholder}>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"/>
            </svg>
            <span>Assine aqui</span>
          </div>
        )}
      </div>
      <div className={styles.actions}>
        <button type="button" className={styles.clearBtn} onClick={clear}>
          Limpar
        </button>
      </div>
    </div>
  )
}
