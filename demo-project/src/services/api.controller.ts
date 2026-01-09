
/**
 * REST API Controller
 * HTTP endpoint handlers for the application
 */
export class ApiController {
    constructor(
        private authService: AuthService,
        private userService: UserService
    ) {}

    // GET /api/users
    async getUsers(req: Request, res: Response) {
        const users = await this.userService.findAll();
        res.json(users);
    }

    // POST /api/users
    async createUser(req: Request, res: Response) {
        const { username, email, password } = req.body;
        const user = await this.userService.create({ username, email, password });
        res.status(201).json(user);
    }

    // GET /api/products
    async getProducts(req: Request, res: Response) {
        const products = await this.productService.findAll();
        res.json(products);
    }

    // POST /api/orders
    async createOrder(req: Request, res: Response) {
        const { items, shippingAddress } = req.body;
        const order = await this.orderService.create({ items, shippingAddress });
        res.status(201).json(order);
    }
}
