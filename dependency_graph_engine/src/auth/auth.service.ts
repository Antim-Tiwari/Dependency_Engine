import { ConflictException, Injectable, NotFoundException, UnauthorizedException } from "@nestjs/common";
import { InjectModel } from "@nestjs/sequelize";
import { UserEntity } from "../entities/user.entity";
import { LoginDto, RegisterDto } from "./auth.dto";
import bcrypt from 'bcrypt';
import { JwtService } from "@nestjs/jwt";

@Injectable()
export class AuthService {
    constructor(
        @InjectModel(UserEntity)
        private readonly userModel: typeof UserEntity,
        private readonly jwtService: JwtService,
    ) {}

    async createUser(createUser: RegisterDto) {
        const { email, password, name } = createUser;

        // If email exists
        const existingUser = await this.userModel.findOne({
            where: {
                email
            },
        });

        if(existingUser) {
            throw new ConflictException('User already exists');
        }

        // Hash the password
        const hashPassword = await bcrypt.hash(password, 10)
        
        const newUser = this.userModel.create({
            email,
            passwordHash: hashPassword,
            name,
        });

        return {
            message: 'User created successfully',
            user: {
                email,
                name,
            },
        }
    }

    async loginUser(loginUser: LoginDto) {
        const {email,password} = loginUser;
        
        const user = await this.userModel.findOne({
            where: {
                email,
            },
        });

        // if user doesn't exists
        if(!user){
            throw new NotFoundException('User does not exists');
        }

        // validate user
        const isPasswordValid = await bcrypt.compare(password, user.passwordHash);

        if(!isPasswordValid){
            throw new UnauthorizedException('User Unauthorized');
        }

        return this.generateToken(user.id, user.email);
    }

    private generateToken(userId: string, email: string){
        const accessToken = this.jwtService.sign({
            userId,
            email,
        }, {
            expiresIn: '1h',
        });

        return accessToken;
    }
}
