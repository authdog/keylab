import { JsonWebTokenError } from "./jwt-error"

export class JwksEndpointError extends JsonWebTokenError {
    code = 502
    statusCode: number
    constructor(message: string, statusCode: number) {
        super(message)
        this.name = "JwksEndpointError"
        this.statusCode = statusCode
    }
}
