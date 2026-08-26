
export class PaginationResponse {
    page!: number;
    limit!: number;
    total_item!: number;
    total_page!: number;
    can_next!: boolean;
    can_prev!: boolean;
}
