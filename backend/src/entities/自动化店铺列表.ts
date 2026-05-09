import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from "typeorm";

@Entity("自动化店铺列表")
export class 自动化店铺列表 {
  @PrimaryGeneratedColumn({ type: "bigint" })
  ID!: number;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  电脑编号!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  店铺名称!: string;

  @Column({ type: "datetime", nullable: true })
  巡检时间!: Date;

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

  @Column({ type: "nvarchar", length: 500, nullable: true })
  总曝光量!: string;

  @Column({ type: "bigint", nullable: true })
  商品数量!: number;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  电脑自定义名称!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  营业执照名称!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  法人!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  店铺手机号!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  营业执照!: string;

  @Column({ type: "datetime", nullable: true })
  上架更新时间!: Date;

  @Column({ type: "bigint", nullable: true })
  上架数量!: number;

  @Column({ type: "bigint", nullable: true })
  昨天总曝光!: number;

  @Column({ type: "bigint", nullable: true })
  前天总曝光量!: number;

  @Column({ type: "float", nullable: true })
  巡检周期!: number;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  客服账号!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  客服密码!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  当天成交数量!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  当前余额!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  待发货!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  待收货!: string;
}
