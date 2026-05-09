import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
} from "typeorm";

@Entity("服务器电脑列表")
export class 服务器电脑列表 {
  @PrimaryGeneratedColumn({ type: "bigint" })
  ID!: number;

  @Column({ type: "nvarchar", length: 500 })
  电脑名称!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  备注?: string;

  @Column({ type: "nvarchar", length: 100, nullable: true })
  远程IP?: string;

  @Column({ type: "int", nullable: true })
  远程端口?: number;

  @Column({ type: "nvarchar", length: 200, nullable: true })
  远程用户名?: string;

  @Column({ type: "nvarchar", length: 1000, nullable: true })
  远程密码密文?: string;

  @Column({ type: "nvarchar", length: 50, nullable: true })
  远控协议?: string;

  @Column({ type: "bit", nullable: true })
  启用远控?: boolean;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  远控备注?: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  FGC_Creator?: string;

  @Column({ type: "datetime", nullable: true })
  FGC_CreateDate?: Date;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  FGC_LastModifier?: string;

  @Column({ type: "datetime", nullable: true })
  FGC_LastModifyDate?: Date;
}
