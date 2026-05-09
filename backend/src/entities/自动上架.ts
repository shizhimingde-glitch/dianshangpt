import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from "typeorm";

@Entity("自动上架")
export class 自动上架 {
  @PrimaryGeneratedColumn({ type: "bigint" })
  ID!: number;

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
  产品!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  商品类目!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  商品标题!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  主图文件夹名称!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  功能1!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  功能2!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  功能3!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  功能4!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  功能5!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  功能6!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  规格类型!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  是否为特殊用途化妆品!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  产品类型!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  保质期!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  适用人群!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  包装方式!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  适用季节!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  适用肤质!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  详情图路径!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  SKU净含量!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  SKU规格类型!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  净含量备注!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  自定义sku1!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  自定义sku2!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  自定义sku3!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  SKU图路径!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  拼单价3件!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  拼单价2件!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  拼单价1件!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  单买价3件!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  单买价2件!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  单买价1件!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  规格编码3件!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  规格编码2件!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  规格编码1件!: string;

  @Column({ type: "nvarchar", length: 500 })
  编号!: string;
}
