export interface ProductResponse {
  id: string;
  name: string;
  description?: string;
  price: string;
  active: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface CreateProductRequest {
  name: string;
  description?: string;
  price: number;
  active?: boolean;
}

export interface UpdateProductRequest {
  name?: string;
  description?: string;
  price?: number;
  active?: boolean;
}
