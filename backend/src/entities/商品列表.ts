import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from "typeorm";

@Entity("商品列表")
export class 商品列表 {
  @PrimaryGeneratedColumn({ type: "bigint" })
  ID!: number;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  电脑编号!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  店铺名称!: string;

  @Column({ type: "bigint" })
  商品ID!: number;

  @Column({ type: "bigint", nullable: true })
  曝光量!: number;

  @Column({ type: "datetime", nullable: true })
  巡检时间!: Date;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  备注!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  商品名称!: string;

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

  @Column({ type: "bigint", nullable: true })
  昨天曝光量!: number;

  @Column({ type: "bigint", nullable: true })
  前天曝光量!: number;

  @Column({ type: "bigint", nullable: true })
  上一条曝光量!: number;

  @Column({ type: "bigint", nullable: true })
  十二小时前曝光量!: number;

  @Column({ type: "int", nullable: true, default: () => "0" })
  当前预警级别!: number;

  @Column({ type: "bit", nullable: true, default: () => "0" })
  一级预警已触发!: boolean;

  @Column({ type: "bit", nullable: true, default: () => "0" })
  二级预警已触发!: boolean;

  @Column({ type: "datetime", nullable: true })
  最后预警时间!: Date;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  刷单状态!: string;

  @Column({ type: "datetime", nullable: true })
  上架时间!: Date;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  商品状态!: string;
}
