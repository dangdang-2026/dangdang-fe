import { apiClient } from '@/api/axios'
import type { ReportReason } from '@/types/community'

// 화면 신고 이유 → 서버 ReportReason(U-12 8개). 걱정되는 글(CRISIS)은 운영자 처리함 맨 위로
const REASON: Record<ReportReason, string> = {
  medical: 'MEDICAL_ADVICE',
  compare: 'NUMBER_COMPARE',
  ad: 'AD_SALES',
  privacy: 'PRIVACY',
  abuse: 'ABUSE',
  crisis: 'CRISIS',
  misinfo: 'MISINFO',
  etc: 'ETC',
}

// 글 · 댓글 신고. 같은 대상을 다시 신고해도 200, 내 글은 REPORT_40001
export async function report(
  targetType: 'POST' | 'COMMENT',
  targetId: string,
  reason: ReportReason,
  // 기타일 때 직접 쓴 이유(서버는 기타만 저장)
  detail?: string,
) {
  await apiClient.post('/reports', {
    targetType,
    targetId: Number(targetId),
    reason: REASON[reason],
    detail: reason === 'etc' && detail?.trim() ? detail.trim() : undefined,
  })
}
