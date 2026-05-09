import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from "typeorm";

@Entity("店铺流量检测")
export class 店铺流量检测 {
  @PrimaryGeneratedColumn({ type: "bigint" })
  ID!: number;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  店铺名称!: string;

  @Column({ type: "datetime", nullable: true })
  检测时间!: Date;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  备注!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  电脑编号!: string;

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

  @Column({ type: "nvarchar", length: 500, nullable: true })
  排序!: string;
}
