'use client'

import { ReactNode, useState, useEffect } from 'react'
import { resolveApiAssetUrl, sanitizeImageSrc } from '../lib/safeUrl'

interface PaymentQrDisplayProps {
  method: 'bKash' | 'Nagad'
  qrUrl?: string | null
  previewBlobUrl?: string | null
  sizeClass?: string
  className?: string
  emptyFallback?: ReactNode
}

export default function PaymentQrDisplay({
  method,
  qrUrl,
  previewBlobUrl,
  sizeClass = 'size-48',
  className = '',
  emptyFallback = null,
}: PaymentQrDisplayProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null)

  const sanitizedSavedUrl = sanitizeImageSrc(qrUrl, '')
  const resolvedSavedUrl = sanitizedSavedUrl ? resolveApiAssetUrl(sanitizedSavedUrl) : ''
  const safeBlobPreview = previewBlobUrl && previewBlobUrl.startsWith('blob:') ? previewBlobUrl : ''
  const activeSrc = safeBlobPreview || resolvedSavedUrl

  useEffect(() => {
    setFailedSrc(null)
  }, [activeSrc])

  const showCustomImage = Boolean(activeSrc && failedSrc !== activeSrc)

  if (!showCustomImage) {
    return <>{emptyFallback}</>
  }

  return (
    <div className={`inline-flex flex-col items-center ${className}`}>
      <div
        className={`mx-auto ${sizeClass} rounded-2xl bg-white p-3 shadow-xl grid place-items-center relative overflow-hidden`}
      >
        <img
          src={activeSrc}
          alt={`${method} QR Code`}
          onError={() => setFailedSrc(activeSrc)}
          className="size-full object-contain rounded-lg"
        />
      </div>
      <span className="mt-2 text-[11px] font-semibold text-slate-300">
        {method} QR কোড স্ক্যান করুন
      </span>
    </div>
  )
}
