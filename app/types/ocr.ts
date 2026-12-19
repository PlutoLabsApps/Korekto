export interface OcrExtractionFileDto {
  fileId: string
  originalFilename: string
  pageOrder: number
  text: string
  confidence: number
  engine: string
  extractedAt: string
}

export interface SubmissionOcrResponse {
  submissionId: string
  files: OcrExtractionFileDto[]
}
