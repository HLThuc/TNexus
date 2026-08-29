
export class PaginationResponse {
    page!: number;
    limit!: number;
    totalItem!: number;
    totalPage!: number;
    canNext!: boolean;
    canPrev!: boolean;
}
