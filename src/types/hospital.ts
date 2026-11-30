export type Department = '산부인과' | '내분비내과' | '영양 상담' | '기타'

// 심평원 병원정보에서 찾은 병원. 직접 적으면 주소·종류 없음
export type HospitalInfo = {
  // 심평원 요양기호. 검색으로 고른 병원만
  hiraCode?: string
  name: string
  // 예: 상급종합병원 · 의원
  kind?: string
  address?: string
  phone?: string
}

// 내가 다니는 병원. 첫 번째가 대표 병원(홈·진료 탭의 다음 진료)
export type Hospital = HospitalInfo & {
  id: string
  department: Department
  // 진료 일정 연동 전에 기기에만 적은 진료일. 다음 동기화 때 서버 일정으로 옮기고 비움
  // 화면엔 useVisitStore의 nextVisitAt · siteVisits를 씀
  nextVisitAt: string | null
}
