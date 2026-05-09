import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from "typeorm";

@Entity("自动化电脑列表")
export class 自动化电脑列表 {
  @PrimaryGeneratedColumn({ type: "bigint" })
  ID!: number;

  @Column({ type: "nvarchar", length: 500 })
  电脑编号!: string;

  @Column({ type: "nvarchar", length: 100, nullable: true })
  类型?: string;

  @Column({ type: "bigint", nullable: true })
  店铺数量!: number;

  @Column({ type: "bigint", nullable: true })
  正常巡检数量!: number;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  备注!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  自定义名称!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  FGC_Creator!: string;

  @CreateDateColumn({ type: "datetime" })
  FGC_CreateDate!: Date;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  FGC_LastModifier!: string;

  @UpdateDateColumn({ type: "datetime" })
  FGC_LastModifyDate!: Date;

  @Column({ type: "timestamp" })
  FGC_Rowversion!: Buffer;

  @Column({ type: "nvarchar", length: 40, nullable: true })
  FGC_UpdateHelp!: string;

  @Column({ type: "datetime", nullable: true })
  巡检时间!: Date;

  @Column({ type: "float", nullable: true })
  巡检周期!: number;

  @Column({ type: "nvarchar", length: 100, nullable: true })
  远程IP!: string;

  @Column({ type: "int", nullable: true })
  远程端口!: number;

  @Column({ type: "nvarchar", length: 200, nullable: true })
  远程用户名!: string;

  @Column({ type: "nvarchar", length: 1000, nullable: true })
  远程密码密文!: string;

  @Column({ type: "nvarchar", length: 50, nullable: true })
  远控协议!: string;

  @Column({ type: "bit", nullable: true })
  启用远控!: boolean;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  远控备注!: string;
}
